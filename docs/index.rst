PDF LLM Documentation
=====================

PDF LLM is a self-hosted workspace that turns uploaded PDF documents into
structured data. It reads every page with OCR, asks a local language model to
organize the text into a fixed JSON structure, and lets reviewers verify the
result against the page. Documents are processed on your own infrastructure.

.. list-table:: Where to start
   :header-rows: 1
   :widths: 30 70

   * - If you are
     - Read
   * - New to the project
     - :doc:`overview`, then :doc:`installation`
   * - Uploading or verifying documents
     - :doc:`user_guide`, :doc:`reviewer_guide`
   * - Administering accounts and models
     - :doc:`admin_guide`, :doc:`configuration`
   * - Deploying or running the service
     - :doc:`deployment`, :doc:`operations`, :doc:`security`,
       :doc:`troubleshooting`
   * - Changing the code
     - :doc:`architecture`, :doc:`pipeline`, :doc:`development`
   * - Integrating with the API
     - :doc:`api`, :doc:`data_model`

.. important::

   Read :doc:`security` and :doc:`realistic_expectations` before exposing the
   service to other machines or relying on its output.

.. toctree::
   :maxdepth: 2
   :caption: Introduction

   overview
   installation

.. toctree::
   :maxdepth: 2
   :caption: Using PDF LLM

   user_guide
   reviewer_guide
   admin_guide

.. toctree::
   :maxdepth: 2
   :caption: Deployment and operations

   configuration
   deployment
   operations
   security
   troubleshooting

.. toctree::
   :maxdepth: 2
   :caption: Development

   architecture
   pipeline
   frontend
   development
   evaluation

.. toctree::
   :maxdepth: 2
   :caption: Reference

   api
   data_model
   realistic_expectations
