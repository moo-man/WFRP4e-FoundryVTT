import OvercastableTest5e from "./overcast-test5e";

export default class PrayerTest5e extends OvercastableTest5e {
  
  constructor(data)
  {
    super(data);
    if (!data) return
    this.testData.sin = this.actor.system.status.sin.value;
    this.testData.combatCriticals = true;
  }
  
  static fromData(...args)
  {
    return new this(...args);
  }

  async runPreEffects() {
    await super.runPreEffects();
    await Promise.all(this.actor.runScripts("preRollPrayerTest", { test: this}))
    await Promise.all(this.item.runScripts("preRollPrayerTest", { test: this}))
  }

  async runPostEffects() {
    await super.runPostEffects();
    await Promise.all(this.actor.runScripts("rollPrayerTest", { test: this}))
    await Promise.all(this.item.runScripts("rollPrayerTest", { test: this}))
    Hooks.call("wfrp4e:rollPrayerTest", this)
  }


    
  initializeResult()
  {
    super.initializeResult();
    this.result.wrathModifier = this.testData.sin *= 10;
  }

  async computeResult()
  {
    this.initializeOvercasts()
    await super.computeResult();
    await this.computePrayerResult()
  }

  async computePrayerResult()
  {
    if (this.result.success)
    {
      this.result.description = game.i18n.localize("ROLL.PrayGranted");
      this.computeOvercasts();
      this.computeDamage();
    }
    else 
    {
      this.result.description = game.i18n.localize("ROLL.PrayRefused")
    }
  }

  
  async computeDamage()
  {
    let damage = {base: {label: "Base", value: this.result.overcasts.options.damage.initial}};

    if (this.result.overcasts.options.damage.value > this.result.overcasts.options.damage.initial)
    {
      damage.overcasts = {label: "Overcasts", value: this.result.overcasts.options.damage.value - this.result.overcasts.options.damage.initial};
    }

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

    if (this.item.system.damage.addSL)
    {
      damage.SL = {label: `SL`, value: this.result.SL};
    }

    await this.runScripts("computeDamage", {test: this, damage});
    this.result.damage = Object.values(damage).reduce((total, damage ) => total + damage.value, 0);
    this.result.damageBreakdown = damage;
  }

  computeTables()
  {
    super.computeTables();
    delete this.result.tables.critical;
    delete this.result.tables.fumble;

    let unitResult = Number(this.result.roll.toString().split('').pop())
    if (unitResult == 0)
      unitResult = 10;


    if (this.result.fumble || unitResult <= this.testData.sin)
    {
      this.result.tables.wrath = {
        label : game.i18n.localize("ROLL.Wrath"),
        class : "fumble-roll",
        key : "wrath",
        modifier: this.result.wrathModifier
      }
    }
  }

  get damageEffects() 
  {
      return [];
  }

  get targetEffects() 
  {
      return [];
  }

  get areaEffects() 
  {
      return [];
  }

  get prayer() {
    return this.item
  }

}
