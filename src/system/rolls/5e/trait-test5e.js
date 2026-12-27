import AttackTest5e from "./attack-test5e.js";

export default class TraitTest5e extends AttackTest5e {
  
  constructor(data)
  {
    super(data);
    if (!data) return
    if (!this.context.item)
    {
      this.context.itemData = data.trait.toObject();
    }
  }
  
  static fromData(...args)
  {
    return new this(...args);
  }

  get trait() {
    return this.item
  }

  async computeDamage()
  {
    let damage = {};

    if (this.testData.damage)
    {
      damage.base = {label: "Base", value: this.testData.damage};
    }

    if (this.item.system.attack.damage.dice)
    {
      if (!this.testData.damageDiceResult)
      {
        let roll = await new Roll(this.item.system.attack.damage.dice).roll();
        this.testData.damageDiceResult = roll.total;
        roll.toMessage({flavor: "Damage", speaker: {alias: this.item.name}});
      }
      damage.dice = {label: `Dice (${this.item.system.attack.damage.dice})`, value: this.testData.damageDiceResult};
    }

    if (this.item.system.attack.damage.SL)
    {
      damage.SL = {label: `SL`, value: this.result.SL};
    }

    await this.runScripts("computeDamage", {test: this, damage})
    this.result.damage = Object.values(damage).reduce((total, damage ) => total + damage.value, 0);
    this.result.damageBreakdown = damage;
  }

}
