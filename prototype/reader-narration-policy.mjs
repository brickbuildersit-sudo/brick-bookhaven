import {sentenceSegments,locate} from './reader-document.mjs';
import {autoBookLanguage,pickLocalVoices,normalizeLanguageTag,languageLabel,voiceLocale} from './voice-policy.mjs';
// Adapter composition of existing document and voice algorithms. The application
// lifecycle accepts this explicit policy port, also permitting deterministic tests.
export const readerNarrationPolicy=Object.freeze({sentenceSegments,locate,autoBookLanguage,pickLocalVoices,normalizeLanguageTag,languageLabel,voiceLocale});
