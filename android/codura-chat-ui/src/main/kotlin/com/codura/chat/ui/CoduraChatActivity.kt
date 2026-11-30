package com.codura.chat.ui

import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.codura.chat.CoduraChatClient
import com.codura.chat.DataStoreChatStore

/** Survives configuration changes; one per Activity. */
class CoduraChatViewModel(client: CoduraChatClient) : ViewModel() {
    val controller = ChatController(client, viewModelScope)
}

/**
 * Drop-in screen: `CoduraChatActivity.start(context, apiUrl, channelKey)`. Uses an `android`
 * Channel Key (publishable); the chat state persists per key in DataStore.
 */
class CoduraChatActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val api = requireNotNull(intent.getStringExtra(EXTRA_API)) { "missing api url" }
        val key = requireNotNull(intent.getStringExtra(EXTRA_KEY)) { "missing channel key" }
        val title = intent.getStringExtra(EXTRA_TITLE)
        setContent {
            val vm: CoduraChatViewModel = viewModel(
                factory = object : androidx.lifecycle.ViewModelProvider.Factory {
                    @Suppress("UNCHECKED_CAST")
                    override fun <T : ViewModel> create(modelClass: Class<T>): T =
                        CoduraChatViewModel(CoduraChatClient(api, key, DataStoreChatStore(applicationContext))) as T
                },
            )
            CoduraChatScreen(vm.controller, title = title, onClose = { finish() })
        }
    }

    companion object {
        const val EXTRA_API = "com.codura.chat.API"
        const val EXTRA_KEY = "com.codura.chat.KEY"
        const val EXTRA_TITLE = "com.codura.chat.TITLE"

        fun start(context: Context, apiUrl: String, channelKey: String, title: String? = null) {
            context.startActivity(
                Intent(context, CoduraChatActivity::class.java)
                    .putExtra(EXTRA_API, apiUrl)
                    .putExtra(EXTRA_KEY, channelKey)
                    .putExtra(EXTRA_TITLE, title),
            )
        }
    }
}
