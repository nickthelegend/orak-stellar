// The Orak for an Android phone. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import java.io.FileInputStream
import java.util.Properties

plugins { id("com.android.application") }

val phone = rootDir.parentFile // apps/phone
val screens = phone.resolve("dist") // what the WebView shows, built by vite and packed into the APK

// The signing key lies outside every repository. orak-android.properties there names it by path: storeFile, storePasswordFile, keyAlias.
val keyHome = File(System.getenv("ORAK_ANDROID_KEYS") ?: "${System.getProperty("user.home")}/.config/orak-android")
val signing = Properties().apply { keyHome.resolve("orak-android.properties").takeIf(File::exists)?.let { f -> FileInputStream(f).use(::load) } }

android {
    namespace = "io.github.nickthelegend.orak"
    compileSdk = 36
    ndkVersion = "27.1.12297006"
    defaultConfig {
        applicationId = "io.github.nickthelegend.orak.stellar"
        minSdk = 29
        targetSdk = 36
        versionCode = 3
        versionName = "0.1.2"
        ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a", "x86_64") }
        externalNativeBuild { cmake { arguments += "-DANDROID_STL=c++_static" } }
    }
    externalNativeBuild { cmake { path = file("src/main/cpp/CMakeLists.txt"); version = "3.22.1" } }
    sourceSets["main"].assets.directories += screens.path
    signingConfigs {
        if (!signing.isEmpty) create("release") {
            storeFile = keyHome.resolve(signing.getProperty("storeFile"))
            storePassword = keyHome.resolve(signing.getProperty("storePasswordFile")).readText().trim()
            keyAlias = signing.getProperty("keyAlias")
            keyPassword = storePassword
            enableV1Signing = false
            enableV2Signing = true
            enableV3Signing = true
        }
    }
    buildTypes {
        debug { applicationIdSuffix = ".test" }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.findByName("release")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures { buildConfig = true }
    androidResources { noCompress += listOf("webp", "woff2") }
    packaging { resources.excludes += listOf("META-INF/*.version", "META-INF/**/LICENSE*", "kotlin/**", "DebugProbesKt.bin") }
    lint { abortOnError = true; warningsAsErrors = false; checkDependencies = false; disable += listOf("UseKtx", "GradleDependency", "AndroidGradlePluginVersion", "NewerVersionAvailable") }
    testOptions.unitTests.all {
        // The unit tests run the real C core, compiled for this computer, and a real laptop's side in Node.
        it.systemProperty("orak.core", phone.resolve("build/host/${System.mapLibraryName("orak")}").path)
        it.systemProperty("orak.phone", phone.path)
        it.testLogging { events("passed", "failed", "skipped"); showStandardStreams = true; exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL }
        it.outputs.upToDateWhen { false }
    }
}

dependencies {
    implementation("androidx.activity:activity:1.12.4")
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("androidx.camera:camera-camera2:1.6.2")
    implementation("androidx.camera:camera-lifecycle:1.6.2")
    implementation("androidx.camera:camera-view:1.6.2")
    implementation("com.google.zxing:core:3.5.4")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20250517") // Android has its own; on a computer there is none
}

tasks.matching { it.name == "preBuild" }.configureEach {
    doFirst { check(screens.resolve("index.html").exists()) { "Setup required: pnpm --filter orak-stellar-phone screens" } }
}
tasks.matching { it.name.endsWith("Release") && (it.name.startsWith("assemble") || it.name.startsWith("package")) }.configureEach {
    val signed = !signing.isEmpty
    doFirst { check(signed) { "Setup required: a signing key in ~/.config/orak-android (apps/phone/README.md says how to make one)" } }
}
