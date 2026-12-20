# Data Model: Deployment

- **CI run**: event type, revision, checks result, and applicable smoke result. Only successful required results authorize publication.
- **Deployment**: type (`preview` or `production`), checked revision, service URL, and result.
- **Pull request**: base branch, source repository, head revision, and number; an internal eligible request can receive its own preview comment.
- **Credentials**: three protected repository secrets; values are never stored in project files.
