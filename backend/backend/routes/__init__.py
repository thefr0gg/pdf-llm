
# Routes
from .home_route import home_router
from .auth_route import auth_router
from .user_route import user_router
from .pdf_route import pdf_router
from .llm_route import llm_router
from .rag_route import rag_router

routes = [
    home_router,
    auth_router,
    user_router,
    pdf_router,
    llm_router,
    rag_router,
]
