const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(email.trim());
}

export interface PasswordCheck {
  minLength: boolean;
  complexityCount: number; // how many of {uppercase, lowercase, digit, symbol} are present
  valid: boolean;
}

const MIN_PASSWORD_LENGTH = 8;
const MIN_COMPLEXITY = 2;

export function checkPassword(password: string): PasswordCheck {
  const minLength = password.length >= MIN_PASSWORD_LENGTH;
  const complexityCount = [/[A-Z]/, /[a-z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(password)).length;
  return { minLength, complexityCount, valid: minLength && complexityCount >= MIN_COMPLEXITY };
}
