package com.codura.sample

import android.content.Context
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.codura.chat.ui.CoduraChatActivity

/** Sample host app (M4-05, Q5 default): enter the API URL + an `android` Channel Key, open chat. */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val prefs = getSharedPreferences("sample", Context.MODE_PRIVATE)
        setContent {
            MaterialTheme {
                Surface(Modifier.fillMaxSize()) {
                    var api by rememberSaveable { mutableStateOf(prefs.getString("api", BuildConfig.DEFAULT_API)!!) }
                    var key by rememberSaveable { mutableStateOf(prefs.getString("key", BuildConfig.DEFAULT_KEY)!!) }
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("Codura Chat sample", style = MaterialTheme.typography.headlineSmall)
                        OutlinedTextField(api, { api = it.trim() }, label = { Text("API URL") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(key, { key = it.trim() }, label = { Text("Channel Key (pk_…)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                        Button(
                            onClick = {
                                prefs.edit().putString("api", api).putString("key", key).apply()
                                CoduraChatActivity.start(this@MainActivity, api, key)
                            },
                            enabled = api.startsWith("http") && key.startsWith("pk_"),
                            modifier = Modifier.fillMaxWidth(),
                        ) { Text("Open chat") }
                        Text(
                            "Use an Android Channel Key from the Admin Console (Channels & keys). " +
                                "The emulator reaches the local stack at http://10.0.2.2:8080.",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                }
            }
        }
    }
}
