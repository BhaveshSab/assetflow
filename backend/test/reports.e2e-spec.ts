import { INestApplication } from '@nestjs/common';
import request from 'supertest';

import { PrismaService } from '../src/prisma/prisma.service';
import {
  auth,
  createAsset,
  createTestApp,
  createUserWithToken,
  resetDatabase,
  seedFixtures,
  type Fixtures,
} from './utils/test-app';

describe('Reports & Analytics (e2e)', () => {
  let app: INestApplication;
  let fixtures: Fixtures;
  let adminToken: string;
  let employeeToken: string;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetDatabase(app);
    fixtures = await seedFixtures(app);
    adminToken = (
      await createUserWithToken(app, {
        name: 'Ava Admin',
        email: 'admin@example.com',
        role: 'ADMIN',
      })
    ).token;
    employeeToken = (
      await createUserWithToken(app, {
        name: 'Priya',
        email: 'priya@example.com',
        departmentId: fixtures.it.id,
      })
    ).token;
  });

  it('returns the dashboard KPIs', async () => {
    await createAsset(app, {
      name: 'Laptop',
      assetTag: 'AF-0001',
      categoryId: fixtures.electronics.id,
    });

    const res = await request(app.getHttpServer())
      .get('/api/reports/dashboard')
      .set(auth(employeeToken))
      .expect(200);

    expect(res.body.assetsAvailable).toBe(1);
    expect(res.body.assetsAllocated).toBe(0);
    expect(res.body.overdueReturns).toBe(0);
    expect(Array.isArray(res.body.overdueList)).toBe(true);
  });

  it('counts overdue allocations', async () => {
    const asset = await createAsset(app, {
      name: 'Laptop',
      assetTag: 'AF-0002',
      categoryId: fixtures.electronics.id,
    });
    const directory = await request(app.getHttpServer())
      .get('/api/org/employees/directory')
      .set(auth(adminToken))
      .expect(200);
    const priya = directory.body.find(
      (u: any) => u.email === 'priya@example.com',
    );

    await request(app.getHttpServer())
      .post('/api/allocations')
      .set(auth(adminToken))
      .send({
        assetId: asset.id,
        holderUserId: priya.id,
        expectedReturnDate: new Date(Date.now() - 86400000).toISOString(),
      })
      .expect(201);

    const res = await request(app.getHttpServer())
      .get('/api/reports/dashboard')
      .set(auth(adminToken))
      .expect(200);
    expect(res.body.overdueReturns).toBe(1);
    expect(res.body.overdueList[0].holderUser.department.name).toBe('IT');

    const overdue = await request(app.getHttpServer())
      .get('/api/allocations/overdue')
      .set(auth(adminToken))
      .expect(200);
    expect(overdue.body.total).toBe(1);
  });

  it('returns the employee KPIs', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/reports/dashboard/employee/kpis')
      .set(auth(employeeToken))
      .expect(200);

    expect(res.body).toHaveProperty('myAllocations');
    expect(res.body).toHaveProperty('myActiveBookings');
  });

  it('builds the analytics payload', async () => {
    await createAsset(app, {
      name: 'Laptop',
      assetTag: 'AF-0003',
      categoryId: fixtures.electronics.id,
    });

    const res = await request(app.getHttpServer())
      .get('/api/reports/analytics')
      .set(auth(adminToken))
      .expect(200);

    expect(res.body.kpis.totalAssets).toBe(1);
    expect(Array.isArray(res.body.utilizationTrend)).toBe(true);
    expect(Array.isArray(res.body.assetStatus)).toBe(true);
  });

  it('windows the utilization trend by the requested range', async () => {
    const thirty = await request(app.getHttpServer())
      .get('/api/reports/analytics?range=30d')
      .set(auth(adminToken))
      .expect(200);
    expect(thirty.body.range).toBe('30d');
    expect(thirty.body.utilizationTrend).toHaveLength(30);

    const sixMonths = await request(app.getHttpServer())
      .get('/api/reports/analytics?range=6m')
      .set(auth(adminToken))
      .expect(200);
    expect(sixMonths.body.utilizationTrend).toHaveLength(6);

    // Year to date buckets per month, January through the current month.
    const ytd = await request(app.getHttpServer())
      .get('/api/reports/analytics?range=ytd')
      .set(auth(adminToken))
      .expect(200);
    expect(ytd.body.utilizationTrend).toHaveLength(new Date().getMonth() + 1);

    // A rate is a share of the whole fleet, so it can never exceed 100%.
    for (const point of thirty.body.utilizationTrend) {
      expect(point.rate).toBeGreaterThanOrEqual(0);
      expect(point.rate).toBeLessThanOrEqual(100);
    }
  });

  it('rejects an unknown analytics range', async () => {
    await request(app.getHttpServer())
      .get('/api/reports/analytics?range=90d')
      .set(auth(adminToken))
      .expect(400);
  });

  it('exports the asset list as CSV', async () => {
    await createAsset(app, {
      name: 'Laptop, 14"',
      assetTag: 'AF-0004',
      categoryId: fixtures.electronics.id,
      location: 'HQ-1F',
    });

    const res = await request(app.getHttpServer())
      .get('/api/reports/export/assets.csv')
      .set(auth(adminToken))
      .expect(200);

    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.text).toContain('assetTag');
    // The comma inside the name has to be quoted.
    expect(res.text).toContain('"Laptop, 14"""');
  });

  it('neutralises CSV formula injection', async () => {
    await createAsset(app, {
      name: '=cmd|calc',
      assetTag: 'AF-0005',
      categoryId: fixtures.electronics.id,
    });

    const res = await request(app.getHttpServer())
      .get('/api/reports/export/assets.csv')
      .set(auth(adminToken))
      .expect(200);

    expect(res.text).not.toMatch(/,=cmd\|calc/);
    expect(res.text).toContain("'=cmd|calc");
  });

  it('keeps the analytics endpoints away from employees', async () => {
    await request(app.getHttpServer())
      .get('/api/reports/analytics')
      .set(auth(employeeToken))
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/reports/export/assets.csv')
      .set(auth(employeeToken))
      .expect(403);
  });

  it('groups the maintenance frequency by asset', async () => {
    const asset = await createAsset(app, {
      name: 'Laptop',
      assetTag: 'AF-0006',
      categoryId: fixtures.electronics.id,
    });

    await request(app.getHttpServer())
      .post('/api/maintenance')
      .set(auth(employeeToken))
      .send({ assetId: asset.id, description: 'Bent' })
      .expect(201);

    const res = await request(app.getHttpServer())
      .get('/api/reports/maintenance-frequency')
      .set(auth(adminToken))
      .expect(200);

    expect(res.body.byAsset.length).toBe(1);
    expect(res.body.byAsset[0].assetId).toBe(asset.id);
  });

  it('returns daily allocated and available counts for asset activity', async () => {
    const prisma = app.get(PrismaService);
    const admin = await prisma.user.findUniqueOrThrow({
      where: { email: 'admin@example.com' },
    });
    const priya = await prisma.user.findUniqueOrThrow({
      where: { email: 'priya@example.com' },
    });
    const DAY = 86_400_000;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const at = (daysAgo: number, hours = 0) =>
      new Date(today.getTime() - daysAgo * DAY + hours * 3_600_000);

    const returnedAsset = await createAsset(app, {
      name: 'Returned Laptop',
      assetTag: 'AF-0010',
      categoryId: fixtures.electronics.id,
    });
    const heldAsset = await createAsset(app, {
      name: 'Held Laptop',
      assetTag: 'AF-0011',
      categoryId: fixtures.electronics.id,
      status: 'ALLOCATED',
    });
    const newAsset = await createAsset(app, {
      name: 'New Laptop',
      assetTag: 'AF-0012',
      categoryId: fixtures.electronics.id,
    });
    const repairAsset = await createAsset(app, {
      name: 'Repair Laptop',
      assetTag: 'AF-0013',
      categoryId: fixtures.electronics.id,
      status: 'UNDER_MAINTENANCE',
    });

    await prisma.asset.update({
      where: { id: returnedAsset.id },
      data: { createdAt: at(10) },
    });
    await prisma.asset.update({
      where: { id: heldAsset.id },
      data: { createdAt: at(3) },
    });
    await prisma.asset.update({
      where: { id: newAsset.id },
      data: { createdAt: at(0) },
    });
    await prisma.asset.update({
      where: { id: repairAsset.id },
      data: { createdAt: at(10) },
    });

    await prisma.allocation.create({
      data: {
        assetId: returnedAsset.id,
        holderUserId: priya.id,
        allocatedById: admin.id,
        status: 'RETURNED',
        allocatedAt: at(4, 1),
        returnedAt: at(1, 1),
      },
    });
    await prisma.allocation.create({
      data: {
        assetId: heldAsset.id,
        holderUserId: priya.id,
        allocatedById: admin.id,
        status: 'ACTIVE',
        allocatedAt: at(2, 1),
      },
    });

    const res = await request(app.getHttpServer())
      .get('/api/reports/asset-activity')
      .set(auth(adminToken))
      .expect(200);

    expect(res.body).toHaveLength(8);
    expect(
      res.body.map(
        (p: { date: string; allocated: number; available: number }) => ({
          allocated: p.allocated,
          available: p.available,
        }),
      ),
    ).toEqual([
      { allocated: 0, available: 1 },
      { allocated: 0, available: 1 },
      { allocated: 0, available: 1 },
      { allocated: 1, available: 0 },
      { allocated: 1, available: 1 },
      { allocated: 2, available: 0 },
      { allocated: 1, available: 1 },
      { allocated: 1, available: 2 },
    ]);
    expect(res.body[0].date).toMatch(/^\d{1,2} [A-Z][a-z]{2}$/);
  });
});
