// Unicode punctuation and symbols count. Whitespace alone is not a symbol.
export const PASSWORD_COMPLEXITY = /^(?=.*\p{Lu})(?=.*[0-9])(?=.*[\p{P}\p{S}])/su;
