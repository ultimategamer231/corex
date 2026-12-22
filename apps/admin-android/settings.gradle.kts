// Corex Admin for Android (docs/admin-android-plan.md). Open this folder in Android
// Studio; it is not part of the pnpm workspace.
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "corex-admin-android"
include(":app")
