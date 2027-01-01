# Unsigned PRODUCT candidate profile (not a release)

The builder is separate from synthetic migration CI and legacy release signing.
It demands an explicit version code greater than 5050 and a version name.
No default or approved official release version is assigned. The builder uses
the exact currently reviewed selected B visual profile and the authorized local
R50.5 reference for launcher input; it verifies their hashes, source/profile
agreement, locked dependencies, JNI notices and final package composition.
The private artifact inputs are not committed. The builder never signs,
installs, publishes, updates Worker or writes the release descriptor.

Invoke with the existing local pinned toolchain and a fresh private output:

    python3 android-build/build-product-candidate.py --source SOURCE --experience APPROVED_V4_UNSIGNED_APK --reference APPROVED_R50_5_APK --jdk JDK --sdk ANDROID_JAR --build-tools BUILD_TOOLS --maven LOCKED_MAVEN_DIR --out NEW_PRIVATE_DIRECTORY --version-code CALLER_APPROVED_CODE --version-name CALLER_APPROVED_NAME

The supplied code/name are build inputs only, not authorization for release.
The production package is org.brick.bookhaven and is bound to native-product-v1.
Missing or mismatched manifest metadata fails closed. No QA transport overlay,
fixture image fallback, CA certificate, or isolated QA package identity is
carried into the new native build. The original launcher is compiled via
AAPT2, the reviewed selected profile is used, the font gate is mandatory,
and package inventory/SBOM are regenerated against the new DEX.
Historical JNI evidence retains its limited original scope. Artifact
promotion is a separate independent product security/migration/rights gate
and requires explicit Founder approval; no release signing is part of this builder.
