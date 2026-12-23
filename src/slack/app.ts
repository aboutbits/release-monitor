import { App } from '@slack/bolt'
import { parseEnv, slackEnv } from '@utils/env'

const { SLACK_BOT_TOKEN, SLACK_APP_TOKEN } = parseEnv(slackEnv)

export const app = new App({
  token: SLACK_BOT_TOKEN,
  appToken: SLACK_APP_TOKEN,
  socketMode: true,
})
