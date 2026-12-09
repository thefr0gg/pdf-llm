
# Routes
from .home_route import home_router
from .auth_route import auth_router
from .user_route import user_router

routes = [
    home_router,
    auth_router,
    user_router,
]
