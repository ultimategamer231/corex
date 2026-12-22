plugins {
    alias(libs.plugins.android.application)
}

// The owner's Firebase file (docs/admin-android.md, step 3) is not in the repository. The
// app builds and runs without it, but then receives no notifications.
if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
} else {
    logger.warn("google-services.json is missing from the app folder: this build receives no notifications.")
}

// The admin the app opens. Release builds always use the live admin; a debug build can
// point at another address, for example `./gradlew installDebug -PadminUrl=http://10.0.2.2:3008`
// for a local admin seen from the Android emulator.
val liveAdminUrl = "https://admin.corexlr.com"
val debugAdminUrl = (findProperty("adminUrl") as String?) ?: liveAdminUrl

android {
    namespace = "com.corexlr.admin"
    compileSdk = 37

    defaultConfig {
        applicationId = "com.corexlr.admin"
        minSdk = 28
        targetSdk = 37
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("String", "ADMIN_URL", "\"$liveAdminUrl\"")
    }

    buildTypes {
        debug {
            buildConfigField("String", "ADMIN_URL", "\"$debugAdminUrl\"")
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    lint {
        warningsAsErrors = false
        abortOnError = true
        checkReleaseBuilds = true
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
        unitTests.isIncludeAndroidResources = true
    }
}

dependencies {
    implementation(libs.androidx.core)
    implementation(libs.androidx.appcompat)
    implementation(libs.androidx.activity)
    implementation(libs.androidx.webkit)
    implementation(libs.androidx.splashscreen)
    implementation(libs.androidx.biometric)
    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.messaging)

    testImplementation(libs.junit)
    testImplementation(libs.json)
    testImplementation(libs.robolectric)
}
