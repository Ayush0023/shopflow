from rest_framework.views import exception_handler


def api_exception_handler(exc, context):
    """Every error has a plain `detail` string the frontend can show, plus field errors when there are any."""
    response = exception_handler(exc, context)
    if response is None:
        return None
    data = response.data
    if isinstance(data, dict) and "detail" in data:
        data["detail"] = str(data["detail"])
        return response
    if isinstance(data, dict):
        first_key = next(iter(data), None)
        first = data.get(first_key) if first_key else None
        if isinstance(first, list) and first:
            first = first[0]
        label = "" if first_key in (None, "non_field_errors") else f"{first_key}: "
        response.data = {"detail": f"{label}{first}", "errors": data}
    elif isinstance(data, list) and data:
        response.data = {"detail": str(data[0]), "errors": data}
    return response
