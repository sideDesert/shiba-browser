export function baseUtility(word) {
  let depth = 0
  let startOfUtility = 0
  for (let i = 0; i < word.length; i++) {
    if (word[i] === '[') depth++
    if (word[i] === ']') depth--
    if (!depth && word[i] === ':') startOfUtility = i + 1
  }
  return word.slice(startOfUtility).replaceAll('!', '')
}
