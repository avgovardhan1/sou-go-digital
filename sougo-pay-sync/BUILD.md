The APK is built by the root GitHub Actions workflow at .github/workflows/build-sougo-pay-sync.yml. It is a debug build for initial device testing, not a Play Store release. Automatic matching remains fail-closed until PhonePe notifications expose the exact SouGo order reference and UTR.
Build workflow now installs only the Android 35 platform and build-tools packages required by this project.

The sync token is encrypted locally with Android Keystore.
