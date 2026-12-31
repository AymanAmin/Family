const PUBLISHERS = new Set(['trusted_contributor', 'admin', 'super_admin'])

/** Whose additions appear at once. The database decides; this only picks the right words on screen. */
export const publishesDirectly = (role: string | null | undefined) => PUBLISHERS.has(role ?? '')
