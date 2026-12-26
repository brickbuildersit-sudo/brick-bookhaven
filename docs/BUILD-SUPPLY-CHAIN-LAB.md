# Synthetic reproducibility and public vendor supply chain
Reference tested: a599c4c519aa6f9d911647bcf33827a5a4f69986. No private inputs,
production endpoints, release signing, installations or deployed application.
This is an incremental gate, not a release certification.

## Reproduction
From the root of a clean tracked source checkout (Linux x86_64):
```sh
CACHE="$(mktemp -d)"
REPORT="$(mktemp -d)"
bash tools/fetch-public-build-inputs.sh "$CACHE"
python -m unittest discover -s android-build/lab -p 'test_zip_assets.py' -v
python android-build/lab/reproducible.py --cache "$CACHE" --report "$REPORT/repro.json" --java-runtime '21.0.13.1'
python tools/restore-public-vendor.py --cache "$CACHE" --out "$REPORT/vendor"
python tools/vendor-sbom.py --vendor "$REPORT/vendor" --output "$REPORT/public-runtime.cdx.json"
```
Use the exact Java release string installed locally; CI chooses Temurin
21.0.9+10, a different explicitly pinned JDK. The JDKs have not been proven
cross-equivalent. Android ZIP SHA-256 values are observed from official downloads
that passed the Android published SHA-1 values; ECJ matches the previous pinned
SHA-256. All three archives are verified before each fresh unpack. The lab never
uses unpacked tool caches. Python builds canonical ZIP_STORED entries sorted by
path, fixed permissions and timestamp, then zipaligns; two clean build roots
with a delay compare both final APK SHA-256 and every entry's SHA-256. Only
native Java, tracked XML resources and two synthetic assets are included;
package is .lab, no INTERNET or REQUEST_INSTALL_PACKAGES, no signing or
private release assets. No official release equivalence is claimed.

## Observed results
- 21 native Java files compiled twice with ECJ 3.40.0, Android Platform 35 r02,
  build-tools 35.0.1, OpenJDK Debian 21.0.13.1+2 and Python 3.12.16.
- Identical synthetic aligned unsigned APK SHA-256
  5f617a94c456692ef7315b206cc3918e1bb0ae92ac41e2742335e9b2251e1804;
  identical DEX, AndroidManifest, resources.arsc and the two fixture hashes.
- ZIP inventory test: 8/8, including duplicate/alias, traversal, backslash,
  file-directory collision, missing and extra assets.
- Two reconstructions of 235 public vendor files from 8 immutable npm
  tarballs verified against known SHA-512. All 15 prior official R50.5 selected
  runtime hashes match. PageFlip 2.0.7 upstream+adapter reproduced exactly,
  including original SHA-256 b718faaf... and adapted 6e05b18b...
- Four negative vendor checks rejected extra, missing, changed bytes and
  duplicate lock records.
- CycloneDX 1.6 public runtime inventory 31 component entries, including
  upstream libarchive and its zlib and bzip2 dependencies. Unknown versions
  are explicit. This is not a vulnerability scan.

## Remaining gates / limits
- CI workflow is proposed, not run at this revision. GitHub action pins
  were observed by querying official repositories' tags v4/v5. Runner
  image ubuntu-24.04 still receives updates; a digest-pinned complete build
  environment is a separate requirement. Python/Temurin availability on
  GitHub hosted runner not tested.
- No release APK build reproducibility proof. Production build has private
  approved media and stable certificate not supplied to CI. Need normalized
  unsigned production staging with exact signed-release private manifest,
  verified locally without exporting asset paths or contents. Existing static
  verifier now compares staged asset names in both directions and rejects ZIP
  aliases/traversal; it does not alone attest a complete signed runtime.
- Public vendor lock covers restored public tree, including all PDF.js
  auxiliary files. It is not an exact all-entry match against the current
  official APK. Need full packaging filtering comparison and inventory of
  private font licenses/hashes separately, not publish private art/audio.
- CVE NOT_RUN. The runtime SBOM links the verified nested libarchive SBOM
  and marks linked PDF/OCR version gaps. Some model upstream licenses and
  exact linked versions remain unresolved: do not declare complete SBOM.
  Next: identify linked PDF.js/Tesseract build inputs from exact upstream
  source commits; pin OSV-Scanner binary and database snapshot, record date
  and run applicable package scans. Manually triage unsupported ecosystems
  and unknown components; fail new unapproved applicable high/critical
  advisories. A zero npm dev audit is not zero runtime CVEs.
- No production artifact or signing key may be uploaded by either CI job.
  Retain only synthetic/public JSON evidence 14 days, contents:read.

## Integration on current experimental branch
Both exact Library patch hashes verified (0a2b6480d9ee5715fc802f17601faa0170c34af32962eba1a9622567e03baeb2 / 2a55770444919c963cd4203b0c2ed6f67549744f500dd859650b741a339f3a10), applied sequentially with git apply --check after 3e79433. Additional Windows test found zipfile normalized the backslash fixture at construction; now inserts raw separator in central/local bytes, and 8/8 tests pass Windows. Public restoration compares immutable Git blobs for PageFlip/notice instead of checkout-dependent CRLF bytes. 317/317 Node tests pass. Workflow read-only and uploads only public/synthetic JSON, exact tool/archive pins checked, no secrets/production artifacts. Current CI synthetic build and vendor restore results pending; gate11/18 not yet marked PASS.

Independent Windows reconstruction: 8 pinned npm tarballs downloaded from registry, all SHA-512 verified; 235/235 files match lock, public SBOM 31 components, unknown linked versions explicit. First CI 52024018069 failed during setup-java because the published Temurin version string uses the LTS suffix. Updated exact version to 21.0.13+9.0.LTS, explicitly listed by that setup-action log, and runtime check to 21.0.13+9. No loosened version range, no private inputs. New CI result pending.

Source verification 52024018014 passed npm verify, dependency audit and SBOM creation but artifact upload tried the literal $RUNNER_TEMP path. Switched both artifact path inputs to GitHub runner.temp expression; shell commands retain environment expansion. This addresses evidence delivery, not the quality threshold. Retest pending.

## Verified CI closure of scoped gate 11
99cf679ea0a3ae6b3b1913063e0d4a174d38e678: source verification [52024293154](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52024293154) SUCCESS, job 160855564002; actual npm developer SBOM artifact 17941891393 (24,741 bytes). Synthetic build [52024293153](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52024293153) SUCCESS, job 160855563812. Two independent unsigned synthetic native APK builds byte-identical SHA256 e09e5b2075cfcfe1c60fbca27177ccc5691230ab8c2c93753664d35b33827abb (21 Java sources), exact ZIP entries, Temurin21.0.13+9-LTS, pinned Android SDK35/ECJ and Python; public restore 235/235 pinned files, SBOM 31 rows. Public synthetic JSON evidence artifact 17940914663 (3,684 bytes) upload verified. npm source/developer checks not full runtime CVE. No APK/signature/private resource shipped through CI. Gate 11 PASS literal scope (checkout and CI pinned inputs, independently reproducible synthetic evidence), not official signed APK equivalence nor immutable full runner image. Gate 18 stays PARTIAL. Promotion remains blocked at 50/100.
