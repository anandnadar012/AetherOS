export class TaskSessionScope<T> {
  private currentId: string | null = null
  private revision = 0
  private readonly values = new Map<string, T>()

  get userId() {
    return this.currentId
  }

  get generation() {
    return this.revision
  }

  switchUser(userId: string | null) {
    if (this.currentId === userId) return false
    this.currentId = userId
    this.revision += 1
    this.values.clear()
    return true
  }

  key(userId: string, date: string) {
    return `${userId}:${date}`
  }

  get(userId: string, date: string) {
    return this.values.get(this.key(userId, date))
  }

  has(userId: string, date: string) {
    return this.values.has(this.key(userId, date))
  }

  set(userId: string, date: string, value: T) {
    this.values.set(this.key(userId, date), value)
  }

  delete(userId: string, date: string) {
    this.values.delete(this.key(userId, date))
  }

  deleteUser(userId: string) {
    const prefix = `${userId}:`
    for (const key of this.values.keys()) if (key.startsWith(prefix)) this.values.delete(key)
  }

  invalidate() {
    this.revision += 1
  }

  isCurrent(userId: string, generation: number) {
    return this.currentId === userId && this.revision === generation
  }
}
