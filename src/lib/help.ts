import { closeOverlay, dropOverlay, openOverlay } from './overlayPage'

/** The three add forms, and adding a relative from inside a person's page. */
export type HelpForm = 'person' | 'relationship' | 'event'
export type HelpTopic = HelpForm | 'profile'
export type HelpRelative = 'father' | 'son' | 'wife' | 'husband'

/** Asks the add menu to open one of the real forms. */
export const ADD_EVENT = 'sila:add'
// A parameter of its own: "screen" belongs to the add form, which stays open (and filled in) underneath.
export const HELP_PARAM = 'help'
const topics: HelpTopic[] = ['person', 'profile', 'relationship', 'event']

export const asTopic = (value: string | null): HelpTopic => topics.find((topic) => topic === value) ?? 'person'
export const openHelp = (topic: HelpTopic = 'person') => openOverlay(HELP_PARAM, topic)
export const dropHelp = () => dropOverlay(HELP_PARAM)
export const closeHelp = () => closeOverlay(HELP_PARAM)
