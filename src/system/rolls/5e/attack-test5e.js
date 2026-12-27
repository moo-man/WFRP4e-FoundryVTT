import SkillTest5e from "./skill-test5e.js";

export default class AttackTest5e extends SkillTest5e {
  
  constructor(data)
  {
    super(data);
    if (!data) return
    this.testData.combatCriticals = true;
    this.testData.damage = data.damage;
    this.testData.charging = data.charging;
  }

  async computeResult()
  {
    await super.computeResult();
    await this.computeDamage()
  }

  async computeDamage()
  {
    let damage = {base: {label: "Base", value: this.testData.damage}, SL: {label: "SL", value: this.result.SL}};

    if (this.item.system.damage.dice)
    {
      if (!this.testData.damageDiceResult)
      {
        let roll = await new Roll(this.item.system.damage.dice).roll();
        this.testData.damageDiceResult = roll.total;
        roll.toMessage({flavor: "Damage", speaker: {alias: this.item.name}});
      }
      damage.dice = {label: `Dice (${this.item.system.damage.dice})`, value: this.testData.damageDiceResult};
    }

    await this.runScripts("computeDamage", {test: this, damage})
    this.result.damage = Object.values(damage).reduce((total, damage ) => total + damage.value, 0);
    this.result.damageBreakdown = damage;
  }

  formatBreakdown()
  {
      let breakdown = super.formatBreakdown();
      breakdown.damage = this.formatDamageBreakdown();
      return breakdown;
  }

  get canUseCriticalDeflection() {
    let result = false;
    const hitLoc = this.data.result.hitloc?.result;
    if (hitLoc) {
      this.targets.forEach(target => {
        if (this.isCritical && !(game.settings.get("wfrp4e", "homebrew").mooCriticalMitigation) && game.wfrp5e.armourCriticals == "4e" && target.physicalNonDamagedArmourAtLocation(hitLoc).length > 0) {
          result = true;
        }
      })
    }
    return result;
  }
  
  static fromData(...args)
  {
    return new this(...args);
  }
}
