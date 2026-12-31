/** Designs a reader can pick for the picture of an occasion. News and memories keep the page of the local paper. */
const festive = ['wedding', 'birth', 'naming', 'graduation', 'general', 'other']
export const isInvite = (type: string) => type === 'death' || festive.includes(type)
export const inviteStyles = (type: string) => festive.includes(type) ? [{ id: 'gate', label: 'البوابة' }, { id: 'mat', label: 'الطبق' }, { id: 'nile', label: 'ليل النيل' }] : []
