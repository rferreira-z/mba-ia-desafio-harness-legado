import { HealthRepository } from '../repositories/health-repository'

export class HealthService {
  constructor(private health: HealthRepository) {}

  // true quando o banco responde
  async isDatabaseUp() {
    try {
      await this.health.ping()
      return true
    } catch (err) {
      console.log('health: banco fora', err)
      return false
    }
  }
}
