const prefixes = ['shiba-', 'desk-', 'settings-', 'room-chat-', 'window-titlebar-']
const geometry = ['border', 'outline', 'padding', 'margin', 'gap', 'translate', 'transform', 'width', 'height']

function digit(c) {
  return c >= '0' && c <= '9'
}

function alphanumeric(c) {
  return digit(c) || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')
}

export function controlClasses(source) {
  const classes = new Set()
  let token = ''
  for (const c of source + ' ') {
    if (alphanumeric(c) || c === '_' || c === '-') token += c
    else if (token) {
      if (prefixes.some((prefix) => token.startsWith(prefix) && token.length > prefix.length)) classes.add(token)
      token = ''
    }
  }
  return classes
}

export function slugify(name) {
  let slug = ''
  for (const char of name.toLowerCase()) {
    if (alphanumeric(char)) slug += char
    else if (!slug.endsWith('-')) slug += '-'
  }
  return slug
}

export function isGeometryProperty(prop) {
  return geometry.some((prefix) => prop.startsWith(prefix)) || (prop.startsWith('--') && prop.includes('radius'))
}

function hasHexColor(value) {
  return value
    .toLowerCase()
    .split('#')
    .slice(1)
    .some((part) => {
      let size = 0
      while (size < part.length && '0123456789abcdef'.includes(part[size])) size++
      return size >= 3 && size <= 8 && !alphanumeric(part[size]) && part[size] !== '_'
    })
}

export function reviewDeclaration({ prop, value }) {
  if (prop.endsWith('radius') && (value.endsWith('px') || value.endsWith('rem'))) {
    const amount = value.slice(0, value.endsWith('px') ? -2 : -3)
    if (
      amount !== '0' &&
      amount.split('.').length <= 2 &&
      digit(amount.at(-1)) &&
      [...amount].every((c) => digit(c) || c === '.')
    )
      return true
  }
  if (prop.startsWith('margin') || prop.startsWith('translate')) {
    return value
      .split('-')
      .slice(1)
      .some((part) => digit(part[0]))
  }
  return prop.startsWith('border') && hasHexColor(value)
}
