# The C core finds its functions by the name of this class.
-keep class io.github.nickthelegend.orak.Core { *; }
# what the bundled screens call
-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }
-dontobfuscate
