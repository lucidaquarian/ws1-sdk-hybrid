#!/usr/bin/env bash
# Prints the public API of the vendored Workspace ONE Android SDK classes that the
# wrapper uses. Run after `npm run vendor:android` (needs a JDK for javap).
# Usage: scripts/sdk-introspect.sh [android/maven-repo]
set -euo pipefail
REPO="${1:-android/maven-repo}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/classes"

echo "=== VENDORED ARCHIVES"
find "$REPO" \( -name '*.aar' -o -name '*.jar' \) ! -name '*-sources.jar' ! -name '*-javadoc.jar' | sort | while read -r f; do
  echo "$(du -k "$f" | cut -f1) KB  ${f#"$REPO"/}"
  case "$f" in
    *.aar) unzip -qo "$f" classes.jar -d "$WORK/x" 2>/dev/null && unzip -qo "$WORK/x/classes.jar" -d "$WORK/classes" 2>/dev/null || true; rm -rf "$WORK/x" ;;
    *.jar) unzip -qo "$f" -d "$WORK/classes" '*.class' 2>/dev/null || true ;;
  esac
done

cd "$WORK/classes"
echo "=== PACKAGES (class count)"
find . -name '*.class' ! -name '*$*' | sed 's#^\./##; s#/[^/]*$##' | sort | uniq -c | sort -k2 | awk '$1 > 0'

echo "=== CANDIDATE EVENT / CALLBACK TYPES"
find . -name '*.class' ! -name '*$[0-9]*' | sed 's#^\./##; s#\.class$##; s#/#.#g' \
  | grep -E '^com\.(airwatch|ws1|vmware|omnissa)' \
  | grep -E '(Wipe|Lock|Unlock|Event|Listener|Callback|Receiver|Delegate)[A-Za-z$]*$' \
  | grep -vE '\$[0-9]+$' | sort | head -400

KEY_CLASSES=(
  com.airwatch.sdk.SDKManager
  com.airwatch.sdk.AirWatchSDKException
  com.airwatch.sdk.context.SDKContextManager
  com.airwatch.sdk.context.SDKContext
  com.airwatch.app.AWApplication
  com.airwatch.login.SDKBaseActivityDelegate
  'com.airwatch.login.SDKBaseActivityDelegate$Callback'
  com.airwatch.login.SDKGatewayActivityDelegate
  com.airwatch.login.IProxyStatusCallback
  com.airwatch.gateway.clients.AWWebViewDelegate
  com.airwatch.gateway.clients.AWWebViewClient
  com.airwatch.gateway.ui.GatewaySplashActivity
  com.airwatch.notification.PushNotificationManager
  'com.airwatch.notification.PushNotificationManager$Companion'
  com.airwatch.dlp.openIn.UriOpenerFactory
  com.airwatch.dlp.openIn.UriOpener
  com.airwatch.crypto.MasterKeyManager
  com.airwatch.sdk.configuration.SDKConfiguration
  com.airwatch.geofencing.GeofencingUtility
  com.airwatch.app.AWSDKApplication
  'com.airwatch.sdk.context.SDKContext$State'
  'com.airwatch.sdk.context.SDKContext$State$StateChangeListener'
  com.airwatch.sdk.context.SDKStateManager
  com.airwatch.sdk.context.state.SDKRunningState
  'com.airwatch.sdk.context.state.SDKRunningState$StateChangeListener'
  com.airwatch.sdk.context.state.SDKActionListener
  com.airwatch.sdk.SDKClearAction
  com.airwatch.sdk.configuration.BaseConfiguration
  com.airwatch.login.ISDKActivityCallback
  com.airwatch.login.WS1UserInteractionListener
  com.airwatch.login.SDKLoginSessionManager
  com.airwatch.login.IGatewayUICallback
  com.airwatch.event.WS1AnchorEvents
  com.airwatch.event.EventNotification
  com.airwatch.clipboard.CopyPasteManager
  com.airwatch.gateway.IGatewayStatusListener
  com.airwatch.login.ui.activity.SDKSplashActivity
  android.webkit.WebViewClientClassicExt
  com.airwatch.sdk.p2p.EnterpriseWipeChannel
  com.airwatch.sdk.configuration.Configuration
  com.airwatch.sdk.profile.RestrictionPolicy
  com.airwatch.sdk.shareddevice.ClearReasonCode
  com.airwatch.sdk.context.SDKContextException
  com.airwatch.sdk.context.SDKAction
)
for c in "${KEY_CLASSES[@]}"; do
  f="${c//.//}.class"
  echo "=== JAVAP $c"
  if [ -f "$f" ]; then javap -protected -cp . "$c" 2>&1; else echo "(not found)"; fi
done

echo "=== SDKConfigurationKeys (relevant constants)"
if [ -f com/airwatch/sdk/configuration/SDKConfigurationKeys.class ]; then
  javap -constants -cp . com.airwatch.sdk.configuration.SDKConfigurationKeys 2>&1 \
    | grep -E ' = ' | head -400
else
  echo "(not found)"
fi
# Bytecode of the methods whose behaviour the wrapper relies on.
BYTECODE=(
  'com.airwatch.app.AWApplication getEventHandler getMainLauncherIntent onPostCreate'
  'com.airwatch.login.SDKBaseActivityDelegate onCreate onResume isAppReady startLauncherActivity lockSession'
)
for spec in "${BYTECODE[@]}"; do
  read -r cls methods <<<"$spec"
  echo "=== BYTECODE $cls ($methods)"
  javap -c -p -cp . "$cls" 2>&1 | awk -v want=" $methods " '
    /^  [a-z].*\(.*\)/ { name=$0; sub(/\(.*/, "", name); n=split(name, w, " "); show = index(want, " " w[n] " ") > 0 }
    /^$/ { show=0 }
    show { print }' | grep -E '^  [a-z]|invoke|getstatic|instanceof|new |ldc' | head -150
done

echo "=== SDK CLASSES THAT REFERENCE THE PRE-ANDROIDX SUPPORT LIBRARY (android/support/)"
# ws1-sdk.json excludes com.android.support; this list must stay empty for that to be safe.
grep -rl --include='*.class' 'android/support/' . | grep -v '^\./android/support/' | sed 's#^\./##' | sort | head -50 || true
echo "(end of list)"

echo "=== METHODS MENTIONING lock / wipe / clear / timeout / session (public API, com.airwatch.*)"
find com/airwatch -name '*.class' ! -name '*$[0-9]*' | sed 's#\.class$##; s#/#.#g' | sort > "$WORK/all.txt"
xargs -a "$WORK/all.txt" -n 200 javap -public -cp . 2>/dev/null \
  | awk '/^(public|abstract|final| )*.*(class|interface|enum) /{cls=$0; next} {print cls " ::" $0}' \
  | grep -iE ' ::.*\b(on|handle|notify|set|register|add)[A-Za-z]*(Lock|Wipe|Clear|Unlock|TimeOut|Timeout|SessionEnd|Logout|Locked|Wiped)[A-Za-z]*\(' \
  | grep -vE '\$\$|access\$|\$r8' | sed 's/  */ /g' | head -300
echo "=== END"
