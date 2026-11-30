# kotlinx.serialization models of the public Chat API
-keepclassmembers class com.codura.chat.** { *** Companion; }
-keepclasseswithmembers class com.codura.chat.** { kotlinx.serialization.KSerializer serializer(...); }
