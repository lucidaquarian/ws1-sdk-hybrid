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
)
for c in "${KEY_CLASSES[@]}"; do
  f="${c//.//}.class"
  echo "=== JAVAP $c"
  if [ -f "$f" ]; then javap -protected -cp . "$c" 2>&1; else echo "(not found)"; fi
done

echo "=== SDKConfigurationKeys (relevant constants)"
if [ -f com/airwatch/sdk/configuration/SDKConfigurationKeys.class ]; then
  javap -constants -cp . com.airwatch.sdk.configuration.SDKConfigurationKeys 2>&1 \
    | grep -iE 'COPY|PASTE|OFFLINE|RESTRICT|ALLOWED|WHITELIST|CUSTOM|GEOFENC|DLP|OPEN_IN|_GROUP ' | head -120
else
  echo "(not found)"
fi
echo "=== END"
