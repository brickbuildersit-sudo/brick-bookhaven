import unittest
from provider_oracle import parse_provider,marker,assert_same,ProviderError
GOOD='Current WebView Update Service state\n  Current WebView package (name, version): (com.google.android.webview, 124.0.6367.219)\n  Preferred WebView package (name, version): (com.google.android.webview, 124.0.6367.219)\n'
class ProviderTests(unittest.TestCase):
 def test_exact_google(self):
  self.assertEqual(marker(parse_provider(GOOD)),{'providerEnum':'GOOGLE_WEBVIEW','version':'124.0.6367.219'})
 def test_exact_aosp(self):self.assertEqual(marker(parse_provider(GOOD.replace('com.google.android.webview','com.android.webview')))['providerEnum'],'AOSP_WEBVIEW')
 def test_bad(self):
  bad=(GOOD.replace('(name, version): ',''),GOOD.replace('(name, version): (com.google.android.webview, 124.0.6367.219)','is null'),GOOD+GOOD,GOOD+GOOD.replace('com.google.android.webview','com.android.webview'),GOOD.replace('com.google.android.webview','com.example.webview'),GOOD.replace('124.0.6367.219','124.0.2'),GOOD.replace('124.0.6367.219','124.0.6367.219-rc'),GOOD.replace('124.0.6367.219','124.0.6367.219 arbitrary'),GOOD.replace('124.0.6367.219','124.0.6367.99999999'),GOOD+'\ncurrent webview package malformed',GOOD+'Permission Denial',GOOD+'DUMP TIMEOUT','',GOOD+'x'*262145)
  for v in bad:
   with self.subTest(case=bad.index(v)),self.assertRaises(ProviderError):parse_provider(v)
 def test_same(self):
  self.assertEqual(assert_same(parse_provider(GOOD),parse_provider(GOOD)),{'providerEnum':'GOOGLE_WEBVIEW','version':'124.0.6367.219'})
 def test_mutation(self):
  for actual in (GOOD.replace('124.0.6367.219','125.0.6367.219'),GOOD.replace('com.google.android.webview','com.android.webview')):
   with self.assertRaises(ProviderError):assert_same(parse_provider(GOOD),parse_provider(actual))
 def test_bad_marker(self):
  with self.assertRaises(ProviderError):marker(('com.unknown.webview','124.0.1.2'))
if __name__=='__main__':unittest.main()
