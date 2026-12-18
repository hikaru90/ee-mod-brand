import { bindTestReaderLocale } from 'eigen-sdk/official/test-kernel'

// Server text is written in the reader's language (coreApi 1.12.0); specs read English unless they rebind.
bindTestReaderLocale('en')
