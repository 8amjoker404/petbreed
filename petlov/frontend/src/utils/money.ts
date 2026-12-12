export function formatMinor(amount: string | number | null | undefined, currency = 'USD', scale = 2) {
  if (amount == null || amount === '') return '';
  const text = String(amount);
  const negative = text.startsWith('-');
  const digits = (negative ? text.slice(1) : text).padStart(scale + 1, '0');
  const whole = scale === 0 ? digits : digits.slice(0, -scale);
  const fraction = scale === 0 ? '' : `.${digits.slice(-scale)}`;
  return `${negative ? '-' : ''}${currency} ${whole}${fraction}`;
}
