type Linear = { terms: number[]; form: 'number' | 'variable' | 'expression' }
const epsilon = 1e-9

function parseEquation(input: string, variables: string) {
  const text = input.normalize('NFKC').toLowerCase().trim()
    .replace(/−/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/')
  if (!text || text.length > 100) return null
  const pieces = text.match(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+|[a-z=+*/%()-]|\s+/g)
  if (!pieces || pieces.join('') !== text) return null
  const tokens = pieces.filter(piece => piece.trim()).map(piece => piece.replaceAll(',', ''))

  let cursor = 0
  const constant = variables.length
  const number = (value: number): Linear => ({
    terms: Array.from({ length: constant + 1 }, (_, index) => index === constant ? value : 0),
    form: 'number',
  })
  const scale = (line: Linear, multiplier: number): Linear => ({
    terms: line.terms.map(term => term * multiplier), form: 'expression',
  })
  const isConstant = (line: Linear) => line.terms.slice(0, constant).every(value => value === 0)
  const invalid = new Error('Not a linear equation')

  function factor(): Linear {
    const token = tokens[cursor++]
    if (token === '+' || token === '-') {
      const line = factor()
      return { ...scale(line, token === '-' ? -1 : 1), form: line.form === 'number' ? 'number' : 'expression' }
    }
    if (token === '(') {
      const line = sum()
      if (tokens[cursor++] !== ')') throw invalid
      return line
    }
    if (token && /^[\d.]/.test(token)) {
      const percent = tokens[cursor] === '%'
      if (percent) cursor++
      return number(Number(token) / (percent ? 100 : 1))
    }
    const variable = token ? variables.indexOf(token) : -1
    if (variable < 0) throw invalid
    const line = number(0)
    line.terms[variable] = 1
    return { ...line, form: 'variable' }
  }

  function product(): Linear {
    let left = factor()
    while (cursor < tokens.length) {
      const next = tokens[cursor]
      if (next === '/') {
        cursor++
        const right = factor()
        if (!isConstant(right) || right.terms[constant] === 0) throw invalid
        left = scale(left, 1 / right.terms[constant])
      } else if (next === '*' || next === '(' || /^[a-z]$/.test(next)) {
        if (next === '*') cursor++
        const right = factor()
        if (isConstant(right)) left = scale(left, right.terms[constant])
        else if (isConstant(left)) left = scale(right, left.terms[constant])
        else throw invalid
      } else break
    }
    return left
  }

  function sum(): Linear {
    let left = product()
    while (tokens[cursor] === '+' || tokens[cursor] === '-') {
      const sign = tokens[cursor++] === '+' ? 1 : -1
      const right = product()
      left = { terms: left.terms.map((term, index) => term + sign * right.terms[index]), form: 'expression' }
    }
    return left
  }

  try {
    const left = sum()
    if (tokens[cursor++] !== '=') return null
    const right = sum()
    if (cursor !== tokens.length) return null
    const terms = left.terms.map((term, index) => term - right.terms[index])
    if (!terms.every(Number.isFinite)) return null
    return {
      terms,
      solved: (left.form === 'variable' && right.form === 'number') || (right.form === 'variable' && left.form === 'number'),
    }
  } catch (error) {
    if (error !== invalid) throw error
    return null
  }
}

export function checkMathsEquation(input: string, expected: string, variables: string) {
  const actual = parseEquation(input, variables)
  if (!actual) return 'invalid'
  if (actual.solved) return 'solved'
  const model = parseEquation(expected, variables)
  if (!model) throw new Error('Invalid model equation.')
  const pivot = model.terms.slice(0, variables.length).findIndex(term => Math.abs(term) > epsilon)
  if (pivot < 0) throw new Error('Model equation has no variable.')
  const multiplier = actual.terms[pivot] / model.terms[pivot]
  if (!Number.isFinite(multiplier) || multiplier === 0 || !model.terms.every((term, index) => {
    const scaled = term * multiplier
    return Number.isFinite(scaled) && Math.abs(actual.terms[index] - scaled) <= epsilon * Math.abs(multiplier)
  })) return 'incorrect'
  return 'correct'
}
