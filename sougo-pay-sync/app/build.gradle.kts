plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val releaseStorePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
val releaseKeyAlias = System.getenv("ANDROID_KEY_ALIAS")
val releaseKeystoreFile = file("release-key.p12")
val hasReleaseSigning =
    !releaseStorePassword.isNullOrBlank() &&
    !releaseKeyAlias.isNullOrBlank() &&
    releaseKeystoreFile.isFile

android {
    namespace = "com.sougodigital.sync"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.sougodigital.sync"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
    }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = releaseKeystoreFile
                storeType = "PKCS12"
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                // The key was created with the same password as the keystore.
                keyPassword = releaseStorePassword
            }
        }
    }

    buildTypes {
        getByName("release") {
            isMinifyEnabled = false
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    dependencies {
        implementation("com.journeyapps:zxing-android-embedded:4.3.0")
    }
}
