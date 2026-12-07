export class HabitSessionScope {
  private currentId: string | null = null
  private revision = 0

  get userId() { return this.currentId }
  get generation() { return this.revision }

  switchUser(userId: string | null) {
    if (this.currentId === userId) return false
    this.currentId = userId
    this.revision += 1
    return true
  }

  isCurrent(userId: string, generation: number) {
    return this.currentId === userId && this.revision === generation
  }
}
