import pytest
from pydantic import ValidationError

from titlecrm.modules.leads.schemas import ContactIn, ContactUpdate


@pytest.mark.parametrize("model", [ContactIn, ContactUpdate])
def test_a_contact_email_refuses_a_null_character(model: type[ContactIn | ContactUpdate]) -> None:
    with pytest.raises(ValidationError):
        model.model_validate({"email": "0@0.\x00"})
    assert model.model_validate({"email": "a@b.co"}).email == "a@b.co"
