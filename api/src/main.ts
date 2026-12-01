import { apiPublicUrl, env } from './config/env'
import { services } from './container'
import { createApp } from './http/app'

const app = createApp(services, { webOrigin: env.WEB_ORIGIN, jwtSecret: env.JWT_SECRET })

app.listen(env.PORT, () => {
  console.log(`API rodando em ${apiPublicUrl}`)
})
