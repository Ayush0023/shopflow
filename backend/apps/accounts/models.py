from django.contrib.auth.models import AbstractUser
from django.core.validators import RegexValidator
from django.db import models

phone_validator = RegexValidator(r"^[6-9]\d{9}$", "Enter a 10 digit Indian mobile number.")
pincode_validator = RegexValidator(r"^[1-9]\d{5}$", "Enter a valid 6 digit PIN code.")


class User(AbstractUser):
    """Login is by email. `username` stays only because Django admin expects it; we fill it from the email."""

    email = models.EmailField(unique=True)
    phone = models.CharField(max_length=10, blank=True, validators=[phone_validator])

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["username"]

    def __str__(self):
        return self.email


class Address(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="addresses")
    full_name = models.CharField(max_length=120)
    phone = models.CharField(max_length=10, validators=[phone_validator])
    line1 = models.CharField(max_length=200)
    line2 = models.CharField(max_length=200, blank=True)
    city = models.CharField(max_length=80)
    state = models.CharField(max_length=80)
    pincode = models.CharField(max_length=6, validators=[pincode_validator])
    is_default = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-is_default", "-created_at"]
        verbose_name_plural = "addresses"

    def save(self, *args, **kwargs):
        # Only one default address per user; the first address becomes the default.
        if not self.pk and not self.user.addresses.exists():
            self.is_default = True
        super().save(*args, **kwargs)
        if self.is_default:
            self.user.addresses.exclude(pk=self.pk).update(is_default=False)

    def as_text(self) -> str:
        parts = [self.full_name, self.line1, self.line2, f"{self.city}, {self.state} {self.pincode}", f"Phone {self.phone}"]
        return "\n".join(p for p in parts if p)

    def __str__(self):
        return f"{self.full_name}, {self.city}"
