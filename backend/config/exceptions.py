import logging
from rest_framework.views import exception_handler
logger = logging.getLogger('django')


def custom_exception_handler(exc, context):
    response = exception_handler(exc, context)
    if response is not None:
        logger.warning(
            "API exception: %s | View: %s",
            str(exc),
            context.get('view')
        )
        response.data = {
            'success': False,
            'error': response.data
        }
        return response
    logger.exception(
        "Unhandled API exception",
        exc_info=exc
    )
    return response