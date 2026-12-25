// Intentionally limited to short, unitless, binary arithmetic. No evaluation of source text.
const op = /^([+-]?\d{1,8}(?:\.\d{1,6})?)\s*([+\-−×*÷/])\s*([+-]?\d{1,8}(?:\.\d{1,6})?)\s*=\s*([+-]?\d{1,8}(?:\.\d{1,6})?)$/u;
function rational(token) {
  const [whole, decimal=''] = token.replace(/^[+-]/,'').split('.');
  return [BigInt(whole+decimal)*(token.startsWith('-')?-1n:1n),10n**BigInt(decimal.length)];
}
export function checkArithmetic(equation) {
  const match = equation.normalize('NFKC').replace(/−/g,'-').trim().match(op);
  if (!match) return 'unverified';
  const [,l,operator,r,e] = match;
  const [a,b]=rational(l), [c,d]=rational(r), [x,y]=rational(e);
  switch (operator) {
    case '+': return (a*d+c*b)*y===x*b*d?'verified_arithmetic':'conflict';
    case '-': return (a*d-c*b)*y===x*b*d?'verified_arithmetic':'conflict';
    case '×': case '*': return a*c*y===x*b*d?'verified_arithmetic':'conflict';
    case '÷': case '/': return c!==0n && a*d*y===x*b*c?'verified_arithmetic':'conflict';
    default: return 'unverified';
  }
}
