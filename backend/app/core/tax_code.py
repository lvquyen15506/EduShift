"""Vietnamese tax codes (mã số thuế) of employers."""

import re

TAX_CODE_ERROR = (
    'Mã số thuế không hợp lệ. Nhập 10 số, 10 số kèm 3 số chi nhánh, hoặc 12 số với hộ kinh doanh.'
)
SIMULATED_TAX_CODE = 'Doanh nghiệp mô phỏng không có mã số thuế'
_WEIGHTS = (31, 29, 23, 19, 17, 13, 7, 5, 3)


def normalize_tax_code(value: str | None) -> str | None:
    """Return the code without spaces, None when blank, or raise ValueError when it cannot be real.

    Companies have 10 digits whose last one is a check digit, plus `-NNN` for a branch.
    Household businesses use the owner's 12-digit personal number, so treat it as personal data.
    """
    code = re.sub(r'[\s.]', '', value or '')
    if not code:
        return None
    if re.fullmatch(r'[0-9]{12}', code):
        return code
    match = re.fullmatch(r'([0-9]{10})(?:-?([0-9]{3}))?', code)
    if not match:
        raise ValueError(TAX_CODE_ERROR)
    base, branch = match.groups()
    check = 10 - sum(int(digit) * weight for digit, weight in zip(base, _WEIGHTS, strict=False)) % 11
    if check != int(base[9]):
        raise ValueError(TAX_CODE_ERROR)
    return f'{base}-{branch}' if branch else base
