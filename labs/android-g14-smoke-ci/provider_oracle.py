#!/usr/bin/env python3
"""Strict AOSP WebView current-provider identity; no broad parsing fallback."""
import re
KNOWN={'com.google.android.webview':'GOOGLE_WEBVIEW','com.android.webview':'AOSP_WEBVIEW'}
CURRENT=re.compile(r'[ \t]*Current WebView package \(name, version\): \((com\.(?:google\.android|android)\.webview), ([0-9]{1,7}(?:\.[0-9]{1,7}){3})\)[ \t]*')
class ProviderError(RuntimeError):pass
def parse_provider(raw):
    if (not isinstance(raw,str) or not 0<len(raw)<=262144 or 'Permission Denial' in raw or 'DUMP TIMEOUT' in raw):
        raise ProviderError('WEBVIEW_PROVIDER_UNAVAILABLE')
    rows=[line for line in raw.splitlines() if line.strip().casefold().startswith('current webview package')]
    if len(rows)!=1:raise ProviderError('WEBVIEW_PROVIDER_UNKNOWN_OR_DUPLICATE')
    match=CURRENT.fullmatch(rows[0])
    if match is None:raise ProviderError('WEBVIEW_PROVIDER_UNKNOWN')
    package,version=match.groups()
    return package,version
def marker(identity):
    if not isinstance(identity,tuple) or len(identity)!=2 or identity[0] not in KNOWN or not re.fullmatch(r'[0-9]{1,7}(?:\.[0-9]{1,7}){3}',identity[1]):
        raise ProviderError('WEBVIEW_PROVIDER_UNKNOWN')
    return {'providerEnum':KNOWN[identity[0]],'version':identity[1]}
def assert_same(expected,actual):
    marker(expected);marker(actual)
    if expected!=actual:raise ProviderError('WEBVIEW_PROVIDER_OR_VERSION_CHANGED')
    return marker(actual)
