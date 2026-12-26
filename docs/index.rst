PDF LLM Backend
===============

This guide covers running and using PDF LLM, including the web interface,
backend configuration, API, PDF extraction pipeline, and operational limits.

PDF LLM combines a React web interface, a FastAPI backend, PostgreSQL, PaddleOCR,
and a configurable LLM endpoint. The recommended Docker Compose deployment also
includes a llama.cpp server.

.. important::

   The examples use local development values. Before exposing the service to
   other machines, set a private JWT secret, change all sample passwords, use
   HTTPS, and restrict network access to the inference endpoints.

Start with :doc:`installation` to run the application, then follow
:doc:`usage` for the web interface or API. The remaining chapters cover
configuration, processing behavior, and troubleshooting.

.. toctree::
   :maxdepth: 2
   :caption: Project guide

   installation
   configuration
   usage
   api
   pipeline
   realistic_expectations
   troubleshooting

The interactive OpenAPI reference is served by the running backend at
``/docs``; its machine-readable schema is at ``/openapi.json``.
