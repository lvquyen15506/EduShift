import pytest

from app.core.tax_code import normalize_tax_code


@pytest.mark.parametrize(
    ('typed', 'stored'),
    [
        ('0300588569', '0300588569'),
        (' 0300 588 569 ', '0300588569'),
        ('0300588569001', '0300588569-001'),
        ('0300588569-001', '0300588569-001'),
        ('001099012345', '001099012345'),
        ('', None),
        (None, None),
    ],
)
def test_valid_tax_codes_are_stored_in_one_form(typed, stored):
    assert normalize_tax_code(typed) == stored


@pytest.mark.parametrize('typed', ['0300588568', '123', '03005885690', 'abcdefghij', '0300588569-01'])
def test_impossible_tax_codes_are_refused(typed):
    with pytest.raises(ValueError):
        normalize_tax_code(typed)
