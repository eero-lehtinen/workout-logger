package fi.eerolehtinen.lift.healthconnect

import android.content.Intent
import android.util.Log
import androidx.activity.result.ActivityResultLauncher
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.HealthConnectFeatures
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.changes.DeletionChange
import androidx.health.connect.client.changes.UpsertionChange
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.BodyFatRecord
import androidx.health.connect.client.records.LeanBodyMassRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.request.ChangesTokenRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.time.Instant
import kotlin.reflect.KClass
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Reads body measurements from Health Connect for the JS side
 * (apps/web/src/lib/health-connect-native.ts). It only reads and never keeps
 * anything: which records become measurements is decided in JS.
 *
 * Logs carry counts and types, never a measured value.
 */
@CapacitorPlugin(name = "HealthConnect")
class HealthConnectPlugin : Plugin() {
    private companion object {
        const val TAG = "HealthConnect"
        const val PAGE_SIZE = 1000
        const val RATIONALE_ACTION = "androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE"
        const val HEALTH_PERMISSIONS_CATEGORY = "android.intent.category.HEALTH_PERMISSIONS"

        val TYPES: Map<String, KClass<out Record>> = mapOf(
            "weight" to WeightRecord::class,
            "body_fat" to BodyFatRecord::class,
            "lean_body_mass" to LeanBodyMassRecord::class,
        )
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private var permissionLauncher: ActivityResultLauncher<Set<String>>? = null
    private var permissionCall: PluginCall? = null

    override fun load() {
        // Launchers have to be registered before the activity starts.
        permissionLauncher = bridge.registerForActivityResult(
            PermissionController.createRequestPermissionResultContract(),
        ) { granted ->
            val call = permissionCall ?: return@registerForActivityResult
            permissionCall = null
            call.resolve(access(granted))
        }
        notifyIfRationale(activity.intent)
    }

    override fun handleOnNewIntent(intent: Intent) {
        notifyIfRationale(intent)
    }

    /**
     * Health Connect's "privacy policy" link starts the activity with one of
     * these intents (the manifest's filters); JS shows the privacy notice.
     * Retained, since the listener is added after the app has loaded.
     */
    private fun notifyIfRationale(intent: Intent?) {
        val rationale = intent?.action == RATIONALE_ACTION ||
            (intent?.action == Intent.ACTION_VIEW_PERMISSION_USAGE &&
                intent.hasCategory(HEALTH_PERMISSIONS_CATEGORY))
        if (rationale) notifyListeners("rationale", JSObject(), true)
    }

    override fun handleOnDestroy() {
        scope.cancel()
    }

    private fun client(): HealthConnectClient? =
        if (HealthConnectClient.getSdkStatus(context) == HealthConnectClient.SDK_AVAILABLE) {
            HealthConnectClient.getOrCreate(context)
        } else {
            null
        }

    private fun type(call: PluginCall): KClass<out Record>? {
        val type = TYPES[call.getString("type")]
        if (type == null) call.reject("Unknown record type", "BAD_TYPE")
        return type
    }

    private fun access(granted: Set<String>): JSObject {
        val types = JSArray()
        for ((name, type) in TYPES) {
            if (HealthPermission.getReadPermission(type) in granted) types.put(name)
        }
        return JSObject()
            .put("types", types)
            .put("history", HealthPermission.PERMISSION_READ_HEALTH_DATA_HISTORY in granted)
    }

    /** Runs `block` with the client, and rejects the call with a code JS can branch on. */
    private fun withClient(call: PluginCall, block: suspend (HealthConnectClient) -> Unit) {
        val client = client() ?: return call.reject("Health Connect is not available", "UNAVAILABLE")
        scope.launch {
            try {
                block(client)
            } catch (e: SecurityException) {
                call.reject("No permission to read this", "NO_PERMISSION", e)
            } catch (e: Exception) {
                Log.w(TAG, "Health Connect call failed: ${e.javaClass.simpleName}")
                call.reject(e.message ?: "Health Connect call failed", "FAILED", e)
            }
        }
    }

    /** Whether Health Connect is on the device, and whether it can read past 30 days. */
    @PluginMethod
    fun availability(call: PluginCall) {
        val status = when (HealthConnectClient.getSdkStatus(context)) {
            HealthConnectClient.SDK_AVAILABLE -> "available"
            HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> "updateRequired"
            else -> "unavailable"
        }
        val history = client()?.features?.getFeatureStatus(
            HealthConnectFeatures.FEATURE_READ_HEALTH_DATA_HISTORY,
        ) == HealthConnectFeatures.FEATURE_STATUS_AVAILABLE
        call.resolve(JSObject().put("status", status).put("history", history))
    }

    /** The record types the app may read, and whether it may read older than 30 days. */
    @PluginMethod
    fun access(call: PluginCall) = withClient(call) { client ->
        call.resolve(access(client.permissionController.getGrantedPermissions()))
    }

    /**
     * Shows Health Connect's permission screen for `types`, with history
     * access when `history` is set, and resolves like `access`.
     */
    @PluginMethod
    fun requestAccess(call: PluginCall) {
        val launcher = permissionLauncher
        if (client() == null || launcher == null) {
            return call.reject("Health Connect is not available", "UNAVAILABLE")
        }
        val names = call.getArray("types")?.toList<String>() ?: emptyList()
        val permissions = names
            .mapNotNull { TYPES[it] }
            .map { HealthPermission.getReadPermission(it) }
            .toMutableSet()
        if (call.getBoolean("history", false) == true) {
            permissions += HealthPermission.PERMISSION_READ_HEALTH_DATA_HISTORY
        }
        if (permissions.isEmpty()) return call.reject("No types to ask for", "BAD_TYPE")
        permissionCall?.reject("Replaced by a newer request", "REPLACED")
        permissionCall = call
        launcher.launch(permissions)
    }

    /**
     * One page of the records of `type` from `from` (epoch ms, default: all
     * the app may read), oldest first. `pageToken` continues a read.
     */
    @PluginMethod
    fun readRecords(call: PluginCall) {
        val type = type(call) ?: return
        val from = call.data.optDouble("from")
        withClient(call) { client ->
            val response = client.readRecords(
                ReadRecordsRequest(
                    recordType = type,
                    timeRangeFilter = TimeRangeFilter.after(
                        if (from.isNaN()) Instant.EPOCH else Instant.ofEpochMilli(from.toLong()),
                    ),
                    ascendingOrder = true,
                    pageSize = PAGE_SIZE,
                    pageToken = call.getString("pageToken"),
                ),
            )
            val records = JSArray()
            response.records.forEach { record -> toJs(record)?.let(records::put) }
            Log.i(TAG, "read ${response.records.size} ${call.getString("type")} records")
            val result = JSObject().put("records", records)
            if (!response.pageToken.isNullOrEmpty()) result.put("pageToken", response.pageToken)
            call.resolve(result)
        }
    }

    /** A token for the changes to `type` from now on. It expires after 30 days. */
    @PluginMethod
    fun changesToken(call: PluginCall) {
        val type = type(call) ?: return
        withClient(call) { client ->
            val token = client.getChangesToken(ChangesTokenRequest(setOf(type)))
            call.resolve(JSObject().put("token", token))
        }
    }

    /**
     * One page of what changed since `token`: records written or rewritten,
     * the ids of deleted ones, and the token to continue from. `expired`
     * means the token is too old and the type has to be read in full again.
     */
    @PluginMethod
    fun changes(call: PluginCall) {
        val token = call.getString("token") ?: return call.reject("token is required", "BAD_TOKEN")
        withClient(call) { client ->
            val response = client.getChanges(token)
            val result = JSObject().put("expired", response.changesTokenExpired)
            if (!response.changesTokenExpired) {
                val records = JSArray()
                val deleted = JSArray()
                for (change in response.changes) {
                    when (change) {
                        is UpsertionChange -> toJs(change.record)?.let(records::put)
                        is DeletionChange -> deleted.put(change.recordId)
                    }
                }
                Log.i(TAG, "changes: ${records.length()} written, ${deleted.length()} deleted")
                result
                    .put("records", records)
                    .put("deleted", deleted)
                    .put("token", response.nextChangesToken)
                    .put("hasMore", response.hasMore)
            }
            call.resolve(result)
        }
    }

    /** Weights and lean mass in kg, body fat in percent; times in epoch ms. */
    private fun toJs(record: Record): JSObject? {
        val (type, time, value) = when (record) {
            is WeightRecord -> Triple("weight", record.time, record.weight.inKilograms)
            is BodyFatRecord -> Triple("body_fat", record.time, record.percentage.value)
            is LeanBodyMassRecord -> Triple("lean_body_mass", record.time, record.mass.inKilograms)
            else -> return null
        }
        return JSObject()
            .put("id", record.metadata.id)
            .put("type", type)
            .put("time", time.toEpochMilli())
            .put("value", value)
            .put("source", record.metadata.dataOrigin.packageName)
            .put("modified", record.metadata.lastModifiedTime.toEpochMilli())
    }
}
