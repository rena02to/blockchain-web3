from django.test import RequestFactory, SimpleTestCase

from .http import ApiError, json_body, text_field, uint256


class ValidationTests(SimpleTestCase):
    def test_uint256_accepts_bounds_and_normalizes_decimal_strings(self):
        maximum = str(2**256 - 1)
        self.assertEqual(uint256(maximum, positive=True), maximum)
        self.assertEqual(uint256("0"), "0")
        self.assertEqual(uint256("000012", positive=True), "12")

    def test_uint256_rejects_out_of_range_and_non_decimal_input(self):
        for value in ("0", str(2**256), "123" * 27, "", "-1", "1.0", "1e3", " 1", "²", "١", 1, True, None):
            with self.subTest(value=value), self.assertRaises(ApiError):
                uint256(value, positive=True)

    def test_text_field_normalizes_metadata_and_preserves_password_whitespace(self):
        self.assertEqual(text_field({"title": "  Câmera  "}, "title", 6), "Câmera")
        self.assertEqual(text_field({"password": " a "}, "password", 3, strip=False), " a ")
        for value in ("  ", "a" * 7, "a\x00b", "\ud800", None):
            with self.subTest(value=value), self.assertRaises(ApiError):
                text_field({"title": value}, "title", 6)

    def test_json_body_rejects_non_objects_invalid_json_and_wrong_content_type(self):
        factory = RequestFactory()
        valid = factory.post("/", data='{"title":"Fone"}', content_type="application/json")
        self.assertEqual(json_body(valid), {"title": "Fone"})
        for data, content_type, status in (
            ("[]", "application/json", 400),
            ("null", "application/json", 400),
            ("{", "application/json", 400),
            ("{}", "text/plain", 415),
        ):
            request = factory.post("/", data=data, content_type=content_type)
            with self.subTest(data=data, content_type=content_type):
                with self.assertRaises(ApiError) as error:
                    json_body(request)
                self.assertEqual(error.exception.status, status)
