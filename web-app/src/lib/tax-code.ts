export const TAX_CODE_RULE_MESSAGE =
  'Mã số thuế không hợp lệ. Nhập 10 số, 10 số kèm 3 số chi nhánh, hoặc 12 số với hộ kinh doanh.';

const WEIGHTS = [31, 29, 23, 19, 17, 13, 7, 5, 3];

/** Same rule as `normalize_tax_code` in the API: the 10th digit of a company code is a check digit. */
export function isValidTaxCode(value: string): boolean {
  const code = value.replace(/[\s.]/g, '');
  if (/^\d{12}$/.test(code)) return true;
  if (!/^\d{10}(-?\d{3})?$/.test(code)) return false;
  const sum = WEIGHTS.reduce((total, weight, index) => total + weight * Number(code[index]), 0);
  return 10 - (sum % 11) === Number(code[9]);
}
