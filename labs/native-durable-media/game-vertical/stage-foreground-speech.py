#!/usr/bin/env python3
"""Exact synthetic foreground speech only; no legacy annotation, service or install."""
import pathlib,sys,shutil,subprocess
repo,target=map(pathlib.Path,sys.argv[1:])
base=repo/'android-build/src/org/brick/bookhaven/r13'
adapter=repo/'android-build/lab/g17-real-adapter'
for name in ('NativeSpeechController.java','RoomMusicController.java','AndroidRoomMusic.java','WavValidator.java'):
    shutil.copy2(base/name,target/name)
subprocess.run([sys.executable,str(adapter/'typed-stage.py'),str(target),'--speech-only'],check=True)
p=target/'NativeSpeechController.java';s=p.read_text(encoding="utf-8")
# No ReaderService or MainActivity in the permissions-free native library host.
s=s.replace('MainActivity activity','Activity activity').replace('@JavascriptInterface ','').replace('import android.webkit.JavascriptInterface;','')
a=s.index('        public void mediaState(');b=s.index('        public void silence(',a)
s=s[:a]+s[b:]
a=s.index('        public void endMedia()');b=s.index('        public void setRoomMusic(',a)
s=s[:a]+s[b:]
s=s.replace('ReaderService.clear(activity);','').replace('ReaderService.hasSession()','false')
# WAV export/voice-install are unreachable via dispatch; also remove entry methods.
a=s.index('        public void exportPassageWav(');b=s.index('        private void beginWavExport(',a)
s=s[:a]+s[b:]
a=s.index('        public void installLocalVoices()');b=s.index('        public boolean speechReady()',a)
s=s[:a]+s[b:]
assert not any(x in s for x in ('MainActivity','ReaderService','JavascriptInterface','evaluateJavascript','window.dispatchEvent','window.__bookhaven'))
p.write_text(s,encoding="utf-8",newline="\n")
for name in ('ForegroundSpeechDispatch.java','SecureEventSchema.java'):
    shutil.copy2(adapter/'src'/name,target/name)
shutil.copy2(pathlib.Path(__file__).with_name('ForegroundGameCapabilities.java'),target/'ForegroundGameCapabilities.java')
p=target/'SecureEventSchema.java';s=p.read_text(encoding="utf-8")
a=s.index('    private static boolean driveState(');b=s.index('    private static boolean speech(',a)
s=s[:a]+s[b:]
a=s.index('            case "bh-private-update":');b=s.index('            case "bh-native-tts":',a)
s=s[:a]+s[b:]
p.write_text(s,encoding="utf-8",newline="\n")
# Exact foreground event payloads, no extra fields smuggled in typed events.
s=p.read_text(encoding="utf-8").replace('if(!local&&"voices".equals(type))return id.isEmpty();','if(!local&&"voices".equals(type))return j.length()==2&&id.isEmpty();').replace('if(!local&&"range".equals(type))return whole(j,"offset",4000);','if(!local&&"range".equals(type))return j.length()==3&&whole(j,"offset",4000);').replace('return type.matches("start|end|error");','return j.length()==2&&type.matches("start|end|error");')
p.write_text(s,encoding="utf-8",newline="\n")
