package io.github.lucidaquarian.ws1sdk.sdk;

import com.airwatch.sdk.configuration.SDKConfiguration;
import com.airwatch.sdk.configuration.SDKConfigurationKeys;
import com.airwatch.sdk.context.SDKContext;
import com.airwatch.sdk.context.SDKContextManager;

import io.github.lucidaquarian.ws1sdk.core.WS1ErrorCode;
import io.github.lucidaquarian.ws1sdk.core.WS1Lists;
import io.github.lucidaquarian.ws1sdk.core.WS1Exception;

import java.util.List;

/**
 * Restrictions from the SDK profile assigned in the UEM console. Copy/paste and the
 * document restriction belong to the Data Loss Prevention settings and only apply when DLP
 * is enabled.
 */
final class SdkSettings {
    private static final String DLP = SDKConfigurationKeys.TYPE_DATA_LOSS_PREVENTION;

    private SdkSettings() {}

    private static SDKConfiguration config() throws WS1Exception {
        SDKContext ctx = SDKContextManager.getSDKContext();
        SDKConfiguration cfg = ctx == null ? null : ctx.getSDKConfiguration();
        if (cfg == null) throw new WS1Exception(WS1ErrorCode.NOT_INITIALIZED, "The SDK settings are not available yet");
        return cfg;
    }

    private static boolean dlpEnabled(SDKConfiguration cfg) {
        return cfg.getBooleanValue(DLP, SDKConfigurationKeys.ENABLE_DATA_LOSS_PREVENTION);
    }

    static boolean allowCopyPaste() throws WS1Exception {
        SDKConfiguration cfg = config();
        return !dlpEnabled(cfg) || cfg.getBooleanValue(DLP, SDKConfigurationKeys.ENABLE_COPY_PASTE);
    }

    static boolean restrictDocumentToApps() throws WS1Exception {
        SDKConfiguration cfg = config();
        return dlpEnabled(cfg) && cfg.getBooleanValue(DLP, SDKConfigurationKeys.LIMIT_OPEN_WITH);
    }

    static List<String> allowedApplications() throws WS1Exception {
        return WS1Lists.parseAllowedApplications(config().getValue(DLP, SDKConfigurationKeys.ALLOWED_APPLICATIONS));
    }

    static boolean allowOffline() throws WS1Exception {
        return config().getBooleanValue(SDKConfigurationKeys.TYPE_OFFLINE_ACCESS, SDKConfigurationKeys.ENABLE_OFFLINE_ACCESS);
    }
}
