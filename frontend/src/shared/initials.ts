const wordSegmenter = new Intl.Segmenter('en', { granularity: 'word' })
const graphemeSegmenter = new Intl.Segmenter('en')

export function participantInitials(name: string) {
  const words = Array.from(wordSegmenter.segment(name)).filter(word => word.isWordLike)
  const letters = words.length > 1
    ? words.slice(0, 2).map(word => Array.from(graphemeSegmenter.segment(word.segment))[0].segment)
    : Array.from(graphemeSegmenter.segment(words.length ? words[0].segment : name), letter => letter.segment).slice(0, 2)
  return letters.join('').toLocaleUpperCase() || '?'
}
