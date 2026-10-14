export interface ProvisionForm {
  slug: string
  name: string
  admin_email: string
  admin_name: string
}

export function provisionProblem(f: ProvisionForm): string | null {
  if (!f.name.trim()) return 'Give the company a name.'
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(f.slug.trim())) return 'The address name is 2 to 41 lowercase letters, digits or hyphens, not starting with a hyphen.'
  if (!f.admin_name.trim()) return 'Give the first admin a name.'
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.admin_email.trim())) return 'Enter the first admin’s email address.'
  return null
}
