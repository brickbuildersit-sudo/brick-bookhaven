// Raw-only auto/folio bridge for pinned public source. LAB ONLY.
#include <tesseract/baseapi.h>
#include <cstdint>
#include <new>
#include <memory>
namespace {
std::unique_ptr<tesseract::TessBaseAPI> api;
char* text = nullptr;
void clear_text() { delete[] text; text = nullptr; }
}
extern "C" {
int bh_ocr_init() {
  clear_text();
  api.reset(new(std::nothrow) tesseract::TessBaseAPI);
  if(!api) return -1;
  // Local model files are prepared by the trusted fixed-model loader only.
  if(api->Init("/models","spa+eng",tesseract::OEM_LSTM_ONLY)!=0) {api.reset();return -2;}
  api->SetPageSegMode(tesseract::PSM_AUTO);
  api->SetVariable("preserve_interword_spaces","0");
  return 0;
}
int bh_ocr_recognize_gray(const uint8_t* data,uint32_t width,uint32_t height,uint32_t length,uint32_t mode) {
  clear_text();
  if(!api||!data||width==0||height==0||width>2600||height>2600||
    uint64_t(width)*height>3800000||length!=uint64_t(width)*height||(mode!=3&&mode!=8)) return -1;
  // Explicit bounded modes: reset for every call, never carry folio into page recognition.
  api->SetPageSegMode(mode==8?tesseract::PSM_SINGLE_WORD:tesseract::PSM_AUTO);
  api->SetImage(data,width,height,1,width);
  if(api->Recognize(nullptr)!=0)return -2;
  text=api->GetTSVText(0);
  return text?0:-3;
}
const char* bh_ocr_tsv() { return text; }
int bh_ocr_confidence() {return api?api->MeanTextConf():-1;}
void bh_ocr_end() {clear_text();if(api)api->End();api.reset();}
}
