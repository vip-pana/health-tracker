import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { allFeedback, createFeedback, isAdmin, setFeedbackStatus } from '../feedback'
import { deviceLabel } from '../auth/device'
import { FEEDBACK_MAX, FEEDBACK_STATUSES, FEEDBACK_TYPES } from '../../shared/feedback'

export const feedbackInput = z.object({
  type: z.enum(FEEDBACK_TYPES),
  text: z.string().trim().min(3).max(FEEDBACK_MAX),
  // The app page it was sent from (the address, no query), so the team knows where to look.
  page: z.string().trim().max(120).nullish(),
})

export const feedbackRoutes = new Hono()
  // A report from Impostazioni (the chat sends its own through the confirm card).
  .post('/', zValidator('json', feedbackInput), (c) => {
    const row = createFeedback({ ...c.req.valid('json'), source: 'impostazioni', device: deviceLabel(c.req.header('user-agent')) })
    return c.json(row, 201)
  })
  // Admins: every report, and its status.
  .get('/all', (c) => (isAdmin() ? c.json(allFeedback()) : c.json({ error: 'forbidden' }, 403)))
  .patch(
    '/:id',
    zValidator('param', z.object({ id: z.coerce.number().int().positive() })),
    zValidator('json', z.object({ status: z.enum(FEEDBACK_STATUSES) })),
    (c) => {
      if (!isAdmin()) return c.json({ error: 'forbidden' }, 403)
      return setFeedbackStatus(c.req.valid('param').id, c.req.valid('json').status) ? c.json({ ok: true }) : c.json({ error: 'not_found' }, 404)
    },
  )
