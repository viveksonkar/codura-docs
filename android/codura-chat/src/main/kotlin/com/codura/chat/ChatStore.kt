package com.codura.chat

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.first
import java.security.MessageDigest
import java.util.UUID

/**
 * Per-Channel-Key persistence (channels.md §1): two Tenants' chats on one device never share the
 * Visitor ID or the Conversation.
 */
interface ChatStore {
    suspend fun visitorId(channelKey: String): String
    suspend fun conversationId(channelKey: String): String?
    suspend fun setConversationId(channelKey: String, conversationId: String?)
}

/** Keys are stored by a hash of the Channel Key, never the key itself. */
internal fun scope(channelKey: String): String =
    MessageDigest.getInstance("SHA-256").digest(channelKey.toByteArray())
        .take(12).joinToString("") { "%02x".format(it) }

private val Context.coduraStore by preferencesDataStore(name = "codura_chat")

class DataStoreChatStore(private val context: Context) : ChatStore {
    override suspend fun visitorId(channelKey: String): String {
        val key = stringPreferencesKey("visitor_${scope(channelKey)}")
        context.coduraStore.data.first()[key]?.let { return it }
        val fresh = UUID.randomUUID().toString()
        context.coduraStore.edit { prefs -> if (prefs[key] == null) prefs[key] = fresh }
        return context.coduraStore.data.first()[key] ?: fresh
    }

    override suspend fun conversationId(channelKey: String): String? =
        context.coduraStore.data.first()[stringPreferencesKey("conv_${scope(channelKey)}")]

    override suspend fun setConversationId(channelKey: String, conversationId: String?) {
        val key = stringPreferencesKey("conv_${scope(channelKey)}")
        context.coduraStore.edit { prefs -> if (conversationId == null) prefs.remove(key) else prefs[key] = conversationId }
    }
}

/** For tests and ephemeral sessions. */
class InMemoryChatStore : ChatStore {
    private val visitors = mutableMapOf<String, String>()
    private val conversations = mutableMapOf<String, String>()

    override suspend fun visitorId(channelKey: String): String =
        synchronized(this) { visitors.getOrPut(scope(channelKey)) { UUID.randomUUID().toString() } }

    override suspend fun conversationId(channelKey: String): String? = synchronized(this) { conversations[scope(channelKey)] }

    override suspend fun setConversationId(channelKey: String, conversationId: String?) {
        synchronized(this) {
            if (conversationId == null) conversations.remove(scope(channelKey)) else conversations[scope(channelKey)] = conversationId
        }
    }
}
