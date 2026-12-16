PDF LLM Backend
===============

This documentation is for developers and operators running the PDF LLM backend.
It covers installation, configuration, API usage, the PDF extraction pipeline,
and what the system can and cannot reliably do.

The backend is a FastAPI application backed by PostgreSQL. PDF extraction uses
PaddleOCR followed by a chat-completion request to the configured LLM endpoint.
The Docker Compose deployment includes PostgreSQL, the backend, the frontend,
and a llama.cpp server.

.. important::

   The examples use local development values. Before exposing the service to
   other machines, set a private JWT secret, change all sample passwords, use
   HTTPS, and restrict network access to the inference endpoints.

Start with :doc:`installation` for a new environment, then see
:doc:`usage` and :doc:`api` for operating the application.

.. toctree::
   :maxdepth: 2
   :caption: Backend guide

   installation
   configuration
   usage
   api
   pipeline
   realistic_expectations
   troubleshooting

The interactive OpenAPI reference is served by the running backend at
``/docs``; its machine-readable schema is at ``/openapi.json``.
